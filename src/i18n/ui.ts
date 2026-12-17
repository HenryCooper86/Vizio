// The words of the app in both languages: the shell (top bar, menus, dialogs,
// banner, tutorial card, wire hint) and the workspace (library, selection
// cards, warnings panel chrome, bottom panels, diagram). English is moved
// verbatim from the components; Chinese follows GLOSSARY.md. Numbers, part
// names and pin labels come in as parameters and are never retyped.

import { SEARCH_SHOP, SEARCH_SHOP_TAOBAO } from "../parts/shops";
import type { Capability } from "../parts/types";
import type { WireType } from "../tables/pinTable";
import { cn } from "./checks/shared";
import { listZh, zhGap, type Lang } from "./lang";

/** A connection being made starts and ends on two pins or two ports. */
type EndKind = "pin" | "port";

export interface UiMessages {
  topBar: {
    parts: string;
    designName: string;
    history: string;
    undo: string;
    undoTitle: string;
    redo: string;
    redoTitle: string;
    zoom: string;
    zoomOut: string;
    zoomIn: string;
    zoomLevel(percent: number): string;
    resetZoomTitle: string;
    fit: string;
    fitTitle: string;
    showFlow: string;
    showFlowTitle: string;
    zoomNews(percent: number): string;
    designs: string;
    designsTitle: string;
    examples: string;
    examplesTitle: string;
    share: string;
    shareTitle: string;
    tutorial: string;
    chooseTutorial: string;
    assistant: string;
    assistantTitle: string;
    console: string;
    consoleTitle: string;
    /** Group label of the language switch; bilingual on purpose. */
    language: string;
    more: string;
    /** The theme menu's name, its button's label for the current choice, and its three rows. */
    theme: string;
    themeButton(choice: string): string;
    /** The theme button's tooltip: the current choice, and what the next press gives. */
    themeTitle(choice: string, next: string): string;
    themeChoices: Record<"light" | "dark" | "system", string>;
    /** Save status: the short visible word, the words only screen readers hear after it, and the whole. */
    saved: string;
    savedSr: string;
    savedFull: string;
    saving: string;
    saveError: string;
    readOnlyReason: string;
  };
  conflict: {
    loadGroup: string;
    discardPrompt: string;
    discardAndLoad: string;
    cancel: string;
    load: string;
    keepCopy: string;
  };
  exportMenu: {
    export: string;
    partsList: string;
    pinTable: string;
    diagramPng: string;
    diagramSvg: string;
    /** The design as a KiCad schematic (src/export/kicad.ts). */
    kicad: string;
    summary: string;
    backup: string;
    /** Copies an iframe of the design's embed view (embed.html). */
    embed: string;
    pinSetup: string;
    /** A switch for the PNG and SVG diagrams: Vizio's link and a QR code of the design under the picture. */
    credit: string;
  };
  pinSetupDialog: {
    title: string;
    board: string;
    language: string;
    languageNames: Record<"arduino" | "micropython" | "gpiozero" | "hobot", string>;
    noBoard: string;
    /** A board is there, but no code could be made for it. */
    noCode: string;
    copy: string;
    copied: string;
    copyFailed: string;
    download: string;
    close: string;
    codeLabel: string;
    /** The choice between the pins' setup and a whole first program. */
    what: string;
    setupChoice: string;
    starterChoice: string;
    starterHint: string;
    starterLabel: string;
    /** A board is there, but nothing a starter program could use is wired to it. */
    noStarter: string;
    /** On a Pico's starter program: opens the Console tab's real-board monitor, which can write it onto the board. */
    toBoard: string;
    toBoardHint: string;
  };
  designs: {
    title: string;
    newName: string;
    openMark: string;
    open(name: string): string;
    rename(name: string): string;
    delete(name: string): string;
    openBtn: string;
    renameBtn: string;
    deleteBtn: string;
    confirmGroup: string;
    confirmDelete(name: string): string;
    cancel: string;
    newDesign: string;
    importJson: string;
    close: string;
    /** The ready-made projects under the maker's own designs. */
    examples: string;
    examplesHint: string;
    openExample(name: string): string;
    exampleOpened(name: string): string;
  };
  banner: { viewing: string; makeCopy: string };
  notice: { dismiss: string; copyThisLink: string; close: string };
  /** The suffix of a copy's name, and how it is joined to the name. */
  copySuffix: string;
  /** The Tutorials list opened by Help. */
  tutorials: {
    title: string;
    inProgress: string;
    done: string;
    close: string;
    /** Under the tutorials: the two pages to read rather than do. */
    more: string;
    guide: string;
    guideLine: string;
    partsRef: string;
    partsRefLine: string;
  };
  /** The Examples gallery: the accessible name of an example's row of part glyphs. */
  examples: { uses: string; search: string; clear: string; noMatches: string; count(shown: number, total: number): string };
  tutorial: {
    region: string;
    close: string;
    offer: string;
    start: string;
    noThanks: string;
    step(n: number, total: number): string;
    next: string;
    finish: string;
    skip: string;
  };
  hint: {
    details: string;
    cancel: string;
    dismiss: string;
    cancelWire: string;
    cancelCable: string;
  };
  /** The start panel on an empty design. */
  start: {
    title: string;
    lead: string;
    board: string;
    example: string;
    tutorial: string;
    guideLead: string;
    guideLink: string;
  };
  library: {
    region: string;
    search: string;
    close: string;
    noMatch(query: string): string;
  };
  /** The selection cards. */
  card: {
    /** The link from a part's card to its entry in the parts reference. */
    reference: string;
    part: string;
    pin: string;
    port: string;
    wire: string;
    cable: string;
    close: string;
    name: string;
    duplicate: string;
    delete: string;
    yes: string;
    no: string;
    /** A number setting's field label with its unit. */
    numberLabel(label: string, unit: string): string;
    wires: string;
    notConnected: string;
    selectWire: string;
    deleteWire: string;
    /** "Select wire …" and "Delete wire …": `name` is a wire's toName or fromToName. */
    selectWireName(name: string): string;
    deleteWireName(name: string): string;
    /** On a pin's card: the wire to the other end, shown and spoken. */
    toText(other: string): string;
    toName(other: string): string;
    /** On a part's card: one of its pins, then the other end. */
    fromToText(pin: string, other: string): string;
    fromToName(pin: string, other: string): string;
    pluggedInto(port: string): string;
    empty: string;
    cableGone: string;
    wireTitle: Record<WireType, string>;
    /** On a ready part's card: what its glow means. */
    ready: string;
  };
  /** One plain line about a pin (describePin) and a pin's spoken name. */
  pin: {
    /** "Arduino Uno R3, pin D9". */
    name(part: string, label: string): string;
    ground: string;
    power: string;
    powerInput: string;
    digital: string;
    digitalInputOnly: string;
    caps: Record<Capability, string | null>;
    serialAny: { both: string; tx: string; rx: string };
    signalInput: string;
    signalOutput: string;
    shifted: string;
    motorOutput: string;
    motorTerminal: string;
    switchContact: string;
    reserved: string;
    follows(rail: string): string;
    logic(volts: string): string;
    tolerant5V: string;
    /** Before an estimated figure. */
    about: string;
    /** Between the words of the line. */
    sep: string;
  };
  warnings: {
    badge(problems: number, todos: number): string;
    region: string;
    none: string;
    toFinish: string;
    /** Before a warning's fix. */
    fix: string;
    /** A warning's link to its check in the user guide. */
    learnMore: string;
    /** On a warning's row: opens the assistant on that warning. */
    ask: string;
    /** The question that button sends. */
    askPrompt(what: string): string;
    /** The row's "Fix": the assistant fixes this warning, and the result always previews (R213). */
    fixWith: string;
    fixPrompt(what: string): string;
    footer: string;
  };
  panel: {
    region: string;
    resize: string;
    tabs: string;
    pinTable: string;
    partsList: string;
    power: string;
    collapse: string;
    expand: string;
    maximize: string;
    /** The 3D view's tab, and its button that makes the panel its tallest (pressed while it is). */
    sim3d: string;
    larger: string;
    /** The 3D tab's button that shows the console beside the view (pressed while it does). */
    beside: string;
  };
  pinTable: {
    build: string;
    resume: string;
    closeBuild: string;
    wired: string;
    unwired: string;
    mark: string;
    unmark: string;
    previous: string;
    next: string;
    review: string;
    finished: string;
    copyToMark: string;
    progress(done: number, total: number): string;
    none: string;
    from: string;
    to: string;
    type: string;
    typeWord: Record<WireType, string>;
    freePins: string;
    /** After "Free pins ·": a part and its free pin labels. */
    freeOn(part: string, pins: string[]): string;
  };
  partsList: {
    currency: string;
    usd: string;
    cny: string;
    none: string;
    part: string;
    qty: string;
    unit: string;
    line: string;
    buy: string;
    total: string;
    unitPrice(name: string): string;
    edited: string;
    resetPrice(name: string): string;
    reset: string;
    buyOn(name: string, shop: string): string;
    /** The tooltip of a Buy link that searches a shop. */
    signInNote(shop: string): string;
    shopGroup: string;
    jd: string;
    taobao: string;
    /** After a starred figure, for screen readers. */
    estimate: string;
  };
  power: {
    load: string;
    typical: string;
    peak: string;
    total: string;
    estimate: string;
  };
  diagram: {
    region: string;
    canvas: string;
    mixed: string;
    samePart: string;
    busy: string;
    alreadyConnected: string;
    /** The live wires' key while the console runs (R166). */
    /** The live wires' key: one name per look a wire can have (LiveLook in WireView.tsx). */
    live: { title: string; high: string; low: string; pwm: string; drive: string; analog: string; float: string; bus: string; off: string; power: string; ground: string };
    wireFailed: string;
    cableFailed: string;
    ambiguous: string;
    covered: string;
    cantTell: string;
    cancelled(kind: EndKind): string;
    chooseOther(kind: EndKind): string;
    /** The hint for a wire or cable waiting by touch. */
    waiting(part: string, label: string, kind: EndKind): string;
    wireAdded(from: string, to: string): string;
    cableAdded(from: string, to: string): string;
    /** A part box's header button. */
    selectPart(part: string): string;
    /** A port pill. */
    port(label: string): string;
    /** A cable's spoken name. */
    cable(from: string, to: string): string;
    /** A cable with no cable type between its ports. */
    cableFallback: string;
  };
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const en: UiMessages = {
  topBar: {
    parts: "Parts",
    designName: "Design name",
    history: "History",
    undo: "Undo",
    undoTitle: "Undo (Ctrl/⌘ Z)",
    redo: "Redo",
    redoTitle: "Redo (Shift Ctrl/⌘ Z)",
    zoom: "Zoom",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    zoomLevel: (p) => `Zoom ${p}%, reset to 100%`,
    resetZoomTitle: "Reset zoom to 100%",
    fit: "Fit to content",
    fitTitle: "Fit the whole design",
    showFlow: "Show flow",
    showFlowTitle: "Animate which way power and one-way signals run along the wires",
    zoomNews: (p) => `Zoom ${p}%`,
    designs: "Designs",
    designsTitle: "Your designs",
    examples: "Examples",
    examplesTitle: "Ready-made projects to open and change",
    share: "Share",
    shareTitle: "Share a link",
    tutorial: "Tutorial",
    chooseTutorial: "Choose a tutorial",
    assistant: "Assistant",
    assistantTitle: "Ask an AI about your design (uses your own key)",
    console: "Console",
    consoleTitle: "Simulate a board and the parts wired to it",
    language: "Language / 语言",
    more: "More",
    theme: "Theme",
    themeButton: (c) => `Theme: ${c}`,
    themeTitle: (c, next) => `Theme: ${c}. Press for ${next}.`,
    themeChoices: { light: "Light", dark: "Dark", system: "Match system" },
    saved: "Saved",
    savedSr: " on this device",
    savedFull: "Saved on this device",
    saving: "Saving…",
    saveError: "Couldn't save",
    readOnlyReason: "Not saved — make your own copy to keep it.",
  },
  conflict: {
    loadGroup: "Load the other tab's version",
    discardPrompt: "Discard your edits here and load the other tab's version?",
    discardAndLoad: "Discard and load",
    cancel: "Cancel",
    load: "Load the other tab's version",
    keepCopy: "Keep mine as a copy",
  },
  exportMenu: {
    export: "Export",
    partsList: "Parts list (CSV)",
    pinTable: "Pin table (CSV)",
    diagramPng: "Diagram (PNG)",
    diagramSvg: "Diagram (SVG)",
    kicad: "KiCad schematic (.kicad_sch)",
    summary: "Printable summary",
    backup: "Design backup (JSON)",
    embed: "Embed code (HTML)",
    pinSetup: "Pin setup code…",
    credit: "Add Vizio's link and a QR code to pictures",
  },
  pinSetupDialog: {
    title: "Pin setup code",
    board: "Board",
    language: "Language",
    languageNames: { arduino: "Arduino (C++)", micropython: "MicroPython", gpiozero: "Python (gpiozero)", hobot: "Python (Hobot.GPIO)" },
    noBoard: "Add a board first.",
    noCode: "Vizio couldn't write code for this board.",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Couldn't copy",
    download: "Download",
    close: "Close",
    codeLabel: "Pin setup code",
    what: "Code",
    setupChoice: "Pin setup",
    starterChoice: "Starter program",
    starterHint: "A short program that tries each wired part once: upload it to see your wiring work, then make it your own.",
    starterLabel: "Starter program",
    noStarter: "Nothing wired to this board can go in a starter program yet. Wire a part to its pins first.",
    toBoard: "Put it on a Pico over USB…",
    toBoardHint: "Opens the Console tab's real board monitor, which can write this program onto a Pico running MicroPython and start it.",
  },
  designs: {
    title: "Designs",
    newName: "New name",
    openMark: " (open)",
    open: (n) => `Open ${n}`,
    rename: (n) => `Rename ${n}`,
    delete: (n) => `Delete ${n}`,
    openBtn: "Open",
    renameBtn: "Rename",
    deleteBtn: "Delete",
    confirmGroup: "Confirm delete",
    confirmDelete: (n) => `Delete "${n}"? This can't be undone.`,
    cancel: "Cancel",
    newDesign: "New design",
    examples: "Examples",
    examplesHint: "Ready-made projects. Opening one makes your own copy to change.",
    openExample: (n) => `Open the ${n} example`,
    exampleOpened: (n) => `Opened a copy of the ${n} example.`,
    importJson: "Import JSON",
    close: "Close",
  },
  banner: { viewing: "You're viewing a shared design.", makeCopy: "Make my own copy" },
  notice: { dismiss: "Dismiss", copyThisLink: "Copy this link", close: "Close" },
  copySuffix: " (copy)",
  tutorials: {
    title: "Tutorials",
    inProgress: "In progress",
    done: "Done",
    close: "Close",
    more: "To read",
    guide: "User guide",
    guideLine: "How Vizio works, from the first wire to the Console.",
    partsRef: "Parts reference",
    partsRefLine: "Every part's pins and figures, with links to its datasheets.",
  },
  examples: {
    uses: "Parts it uses",
    search: "Search by project, board, or part",
    clear: "Clear search",
    noMatches: "No matching examples. Try another board, part, or project name.",
    count: (shown, total) => shown === total ? `${total} examples` : `${shown} of ${total} examples`,
  },
  tutorial: {
    region: "Tutorial",
    close: "Close",
    offer: "New to Vizio? Build your first wiring in about 2 minutes.",
    start: "Start",
    noThanks: "No thanks",
    step: (n, total) => `Step ${n} of ${total}`,
    next: "Next",
    finish: "Finish",
    skip: "Skip tutorial",
  },
  hint: {
    details: "Details",
    cancel: "Cancel",
    dismiss: "Dismiss",
    cancelWire: "Cancel wire",
    cancelCable: "Cancel cable",
  },
  start: {
    title: "Start a design",
    lead: "Nothing here yet. Pick a way to begin.",
    board: "Pick a board",
    example: "Open an example",
    tutorial: "Take the tutorial",
    guideLead: "New to Vizio?",
    guideLink: "Read the user guide",
  },
  library: {
    region: "Parts library",
    search: "Search parts",
    close: "Close parts",
    noMatch: (q) => `No parts match “${q}”.`,
  },
  card: {
    reference: "Pins and datasheets",
    part: "Part",
    pin: "Pin",
    port: "Port",
    wire: "Wire",
    cable: "Cable",
    close: "Close",
    name: "Name",
    duplicate: "Duplicate",
    delete: "Delete",
    yes: "Yes",
    no: "No",
    numberLabel: (label, unit) => `${label} (${unit})`,
    wires: "Wires",
    notConnected: "Not connected.",
    selectWire: "Select wire",
    deleteWire: "Delete wire",
    selectWireName: (n) => `Select wire ${n}`,
    deleteWireName: (n) => `Delete wire ${n}`,
    toText: (o) => `To ${o}`,
    toName: (o) => `to ${o}`,
    fromToText: (pin, o) => `${pin} → ${o}`,
    fromToName: (pin, o) => `from ${pin} to ${o}`,
    pluggedInto: (p) => `Plugged into ${p}`,
    empty: "Empty",
    cableGone: "This cable's other end is gone.",
    wireTitle: { power: "Power wire", ground: "Ground wire", signal: "Signal wire" },
    ready: "Ready: powered, wired, nothing to fix.",
  },
  pin: {
    name: (part, label) => `${part}, pin ${label}`,
    ground: "ground",
    power: "power",
    powerInput: "power input",
    digital: "digital",
    digitalInputOnly: "digital input only",
    caps: {
      out: null, // implied by "digital"
      pwm: "PWM",
      analog: "analog input",
      "i2c-sda": "I2C SDA",
      "i2c-scl": "I2C SCL",
      "uart-tx": "serial TX",
      "uart-rx": "serial RX",
      "spi-mosi": "SPI MOSI",
      "spi-miso": "SPI MISO",
      "spi-sck": "SPI SCK",
    },
    serialAny: { both: "serial TX/RX (any pin)", tx: "serial TX (any pin)", rx: "serial RX (any pin)" },
    signalInput: "signal input",
    signalOutput: "signal output",
    shifted: "level-shifted signal",
    motorOutput: "motor output",
    motorTerminal: "motor terminal",
    switchContact: "switch contact",
    reserved: "reserved, not for wiring",
    follows: (rail) => `logic level follows ${rail}`,
    logic: (v) => `${v} logic`,
    tolerant5V: "5 V tolerant",
    about: "about ",
    sep: ", ",
  },
  warnings: {
    badge: (problems, todos) => {
      if (problems > 0) return `${plural(problems, "problem")}${todos ? ` · ${todos} to finish` : ""}`;
      return todos ? `${todos} to finish` : "No problems";
    },
    region: "Warnings",
    none: "No problems found.",
    toFinish: "To finish",
    fix: "Fix: ",
    learnMore: "Learn more",
    ask: "Ask the assistant",
    askPrompt: (what) => `Explain this warning and propose a fix for it, changing nothing else: “${what}”`,
    fixWith: "Fix",
    fixPrompt: (what) =>
      `Fix this warning: “${what}” Change only what it needs; leave the rest of the design as it is. Don't delete or disconnect anything to clear it; if the fix needs something the design doesn't give, change nothing and say what is needed.`,
    footer: "These checks catch common mistakes. They don't guarantee a design is safe.",
  },
  panel: {
    region: "Pin table, parts list and power",
    resize: "Resize panel",
    tabs: "Bottom panel",
    pinTable: "Pin table",
    partsList: "Parts list",
    power: "Power",
    collapse: "Collapse panel",
    expand: "Expand panel",
    maximize: "Resize to the tallest or back",
    sim3d: "3D",
    larger: "Larger view",
    beside: "Console beside",
  },
  pinTable: {
    build: "Build",
    resume: "Resume build",
    closeBuild: "Close checklist",
    wired: "Wired",
    unwired: "Unwired",
    mark: "Mark wired",
    unmark: "Mark unwired",
    previous: "Previous connection",
    next: "Next connection",
    review: "Review connections",
    finished: "All connections marked wired.",
    copyToMark: "Make your own copy to record your progress.",
    progress: (done, total) => `${done} of ${total} wired`,
    none: "No wires yet.",
    from: "From",
    to: "To",
    type: "Type",
    typeWord: { power: "Power", ground: "Ground", signal: "Signal" },
    freePins: "Free pins",
    freeOn: (part, pins) => `${part}: ${pins.length ? pins.join(", ") : "none"}`,
  },
  partsList: {
    currency: "Currency",
    usd: "USD",
    cny: "¥ RMB",
    none: "No parts yet.",
    part: "Part",
    qty: "Qty",
    unit: "Unit (approx.)",
    line: "Line (approx.)",
    buy: "Buy",
    total: "Total (approx.)",
    unitPrice: (n) => `Unit price for ${n}`,
    edited: "edited",
    resetPrice: (n) => `Reset price for ${n}`,
    reset: "Reset",
    buyOn: (n, shop) => `Buy ${n} on ${shop} (opens in a new tab)`,
    signInNote: (shop) => `${shop === SEARCH_SHOP_TAOBAO ? "Taobao" : "JD"} may ask you to sign in first.`,
    shopGroup: "Shop for Buy links",
    jd: "JD",
    taobao: "Taobao",
    estimate: " (estimate)",
  },
  power: {
    load: "Load",
    typical: "Typical (mA)",
    peak: "Peak (mA)",
    total: "Total",
    estimate: " (estimate)",
  },
  diagram: {
    region: "Wiring diagram",
    canvas: "Parts and wires",
    mixed: "Ports connect to ports, pins to pins.",
    samePart: "A cable can't join two ports of the same part.",
    busy: "That port already has a cable.",
    alreadyConnected: "Those pins are already connected.",
    live: { title: "Live", high: "High", low: "Low", pwm: "PWM", drive: "Motor current", analog: "Analog level", float: "Not held", bus: "Bus", off: "Off", power: "Supply", ground: "Ground" },
    wireFailed: "Couldn't add that wire.",
    cableFailed: "Couldn't add that cable.",
    ambiguous: "Zoomed in — tap the pin you want.",
    covered: "That pin is covered — move the view to reach it.",
    cantTell: "Can't tell which pin — move the view or tap closer.",
    cancelled: (kind) => (kind === "port" ? "Cable cancelled." : "Wire cancelled."),
    chooseOther: (kind) => `Choose the other ${kind}. Press Escape to cancel.`,
    waiting: (part, label, kind) => `${part} · ${label} — tap the other ${kind}`,
    wireAdded: (a, b) => `Wire added from ${a} to ${b}.`,
    cableAdded: (a, b) => `Cable added from ${a} to ${b}.`,
    selectPart: (part) => `${part}, select part`,
    port: (label) => `${label} port`,
    cable: (a, b) => `Cable: ${a} to ${b}`,
    cableFallback: "Cable",
  },
};

// The Chinese wire type words, shared by the pin table, the wire card's title
// and the tables (src/i18n/tables.ts), so ground reads GND（地） everywhere.
const typeWordZh: Record<WireType, string> = { power: "电源", ground: "GND（地）", signal: "信号" };

const zh: UiMessages = {
  topBar: {
    parts: "元件",
    designName: "设计名称",
    history: "历史",
    undo: "撤销",
    undoTitle: "撤销（Ctrl/⌘ Z）",
    redo: "重做",
    redoTitle: "重做（Shift Ctrl/⌘ Z）",
    zoom: "缩放",
    zoomOut: "缩小",
    zoomIn: "放大",
    zoomLevel: (p) => `缩放 ${p}%，点击重置为 100%`,
    resetZoomTitle: "将缩放重置为 100%",
    fit: "适应内容",
    fitTitle: "适应整个设计",
    showFlow: "显示流向",
    showFlowTitle: "用动画显示电源和单向信号沿导线的流向",
    zoomNews: (p) => `缩放 ${p}%`,
    designs: "设计",
    designsTitle: "你的设计",
    examples: "示例",
    examplesTitle: "现成的项目，可以打开后修改",
    share: "分享",
    shareTitle: "分享链接",
    tutorial: "教程",
    chooseTutorial: "选择教程",
    assistant: "助手",
    assistantTitle: "向 AI 询问你的设计（使用你自己的密钥）",
    console: "控制台",
    consoleTitle: "模拟一块主板和接在它上面的元件",
    language: "Language / 语言",
    more: "更多",
    theme: "主题",
    themeButton: (c) => `主题：${c}`,
    themeTitle: (c, next) => `主题：${c}。点按切换为${next}。`,
    themeChoices: { light: "浅色", dark: "深色", system: "跟随系统" },
    saved: "已保存",
    savedSr: "到这台设备",
    savedFull: "已保存到这台设备",
    saving: "正在保存…",
    saveError: "无法保存",
    readOnlyReason: "未保存——请保存为你自己的副本来保留它。",
  },
  conflict: {
    loadGroup: "加载另一个标签页的版本",
    discardPrompt: "放弃你在这里的修改，并加载另一个标签页的版本吗？",
    discardAndLoad: "放弃并加载",
    cancel: "取消",
    load: "加载另一个标签页的版本",
    keepCopy: "把我的版本保存为副本",
  },
  exportMenu: {
    export: "导出",
    partsList: "元件清单（CSV）",
    pinTable: "引脚表（CSV）",
    diagramPng: "接线图（PNG）",
    diagramSvg: "接线图（SVG）",
    kicad: "KiCad 原理图（.kicad_sch）",
    summary: "可打印摘要",
    backup: "设计备份（JSON）",
    embed: "嵌入代码（HTML）",
    pinSetup: "引脚设置代码…",
    credit: "图片附上 Vizio 链接和二维码",
  },
  pinSetupDialog: {
    title: "引脚设置代码",
    board: "主板",
    language: "语言",
    languageNames: { arduino: "Arduino (C++)", micropython: "MicroPython", gpiozero: "Python (gpiozero)", hobot: "Python (Hobot.GPIO)" },
    noBoard: "请先添加一块主板。",
    noCode: "Vizio 无法为这块主板生成代码。",
    copy: "复制",
    copied: "已复制",
    copyFailed: "无法复制",
    download: "下载",
    close: "关闭",
    codeLabel: "引脚设置代码",
    what: "代码",
    setupChoice: "引脚设置",
    starterChoice: "入门程序",
    starterHint: "一个简短的程序，逐个试一试每个已接线的元件：上传后就能看到接线是否正常，然后再改成你自己的程序。",
    starterLabel: "入门程序",
    noStarter: "这块主板上还没有入门程序能用的元件。请先把元件接到它的引脚上。",
    toBoard: "通过 USB 写到 Pico 上…",
    toBoardHint: "打开控制台标签里的真实主板监视器，它可以把这个程序写到运行 MicroPython 的 Pico 上并运行。",
  },
  designs: {
    title: "设计",
    newName: "新名称",
    openMark: "（已打开）",
    open: (n) => cn`打开${n}`,
    rename: (n) => cn`重命名${n}`,
    delete: (n) => cn`删除${n}`,
    openBtn: "打开",
    renameBtn: "重命名",
    deleteBtn: "删除",
    confirmGroup: "确认删除",
    confirmDelete: (n) => `删除“${n}”？此操作无法撤销。`,
    cancel: "取消",
    newDesign: "新建设计",
    examples: "示例",
    examplesHint: "现成的项目。打开后会得到一份属于你自己的副本，可以随意修改。",
    openExample: (n) => `打开示例：${n}`,
    exampleOpened: (n) => `已打开示例「${n}」的副本。`,
    importJson: "导入 JSON",
    close: "关闭",
  },
  banner: { viewing: "你正在查看分享的设计。", makeCopy: "保存为我自己的副本" },
  notice: { dismiss: "关闭", copyThisLink: "复制此链接", close: "关闭" },
  copySuffix: "（副本）",
  tutorials: {
    title: "教程",
    inProgress: "进行中",
    done: "已完成",
    close: "关闭",
    more: "阅读",
    guide: "使用指南",
    guideLine: "Vizio 怎么用：从第一条导线到控制台。",
    partsRef: "零件参考",
    partsRefLine: "每个零件的引脚和参数，附数据手册链接。",
  },
  examples: {
    uses: "用到的零件",
    search: "按项目、开发板或元件搜索",
    clear: "清除搜索",
    noMatches: "没有匹配的示例。试试其他开发板、元件或项目名称。",
    count: (shown, total) => shown === total ? `共 ${total} 个示例` : `显示 ${shown} 个示例，共 ${total} 个`,
  },
  tutorial: {
    region: "教程",
    close: "关闭",
    offer: "初次使用 Vizio？大约 2 分钟，完成你的第一次接线。",
    start: "开始",
    noThanks: "不用了",
    step: (n, total) => `第 ${n} 步，共 ${total} 步`,
    next: "下一步",
    finish: "完成",
    skip: "跳过教程",
  },
  hint: {
    details: "详情",
    cancel: "取消",
    dismiss: "关闭",
    cancelWire: "取消连接导线",
    cancelCable: "取消连接线缆",
  },
  start: {
    title: "开始一个设计",
    lead: "这里还是空的，选一种方式开始。",
    board: "选择主板",
    example: "打开示例",
    tutorial: "跟着教程做",
    guideLead: "初次使用？",
    guideLink: "阅读使用指南",
  },
  library: {
    region: "元件库",
    search: "搜索元件",
    close: "关闭元件库",
    noMatch: (q) => `没有与“${q}”匹配的元件。`,
  },
  card: {
    reference: "引脚和数据手册",
    part: "元件",
    pin: "引脚",
    port: "接口",
    wire: "导线",
    cable: "线缆",
    close: "关闭",
    name: "名称",
    duplicate: "复制",
    delete: "删除",
    yes: "是",
    no: "否",
    numberLabel: (label, unit) => `${label}（${unit}）`,
    wires: "导线",
    notConnected: "未连接。",
    selectWire: "选择导线",
    deleteWire: "删除导线",
    selectWireName: (n) => `选择导线：${n}`,
    deleteWireName: (n) => `删除导线：${n}`,
    toText: (o) => `到${zhGap("到", o[0] ?? "")}${o}`,
    toName: (o) => `到${zhGap("到", o[0] ?? "")}${o}`,
    fromToText: (pin, o) => `${pin} → ${o}`,
    fromToName: (pin, o) => fromToZh(pin, o),
    pluggedInto: (p) => `已连接到${zhGap("到", p[0] ?? "")}${p}`,
    empty: "未连接线缆",
    cableGone: "这条线缆的另一端已经不在了。",
    wireTitle: {
      power: `${typeWordZh.power}导线`,
      ground: `${typeWordZh.ground}导线`,
      signal: `${typeWordZh.signal}导线`,
    },
    ready: "已就绪：已供电、已连接，没有需要修改的地方。",
  },
  pin: {
    // A name or label can be Chinese ("左电机", "信号", "舵机 1 G"): no gap next to it then.
    name: (part, label) => cn`${part}的引脚${label}`,
    ground: "GND（地）",
    power: "电源",
    powerInput: "电源输入",
    digital: "数字",
    digitalInputOnly: "仅数字输入",
    caps: {
      out: null, // "数字" already says it
      pwm: "PWM",
      analog: "模拟输入",
      "i2c-sda": "I2C SDA",
      "i2c-scl": "I2C SCL",
      "uart-tx": "串口 TX",
      "uart-rx": "串口 RX",
      "spi-mosi": "SPI MOSI",
      "spi-miso": "SPI MISO",
      "spi-sck": "SPI SCK",
    },
    serialAny: { both: "串口 TX/RX（任意引脚）", tx: "串口 TX（任意引脚）", rx: "串口 RX（任意引脚）" },
    signalInput: "信号输入",
    signalOutput: "信号输出",
    shifted: "电平转换后的信号",
    motorOutput: "电机输出",
    motorTerminal: "电机接线端",
    switchContact: "开关触点",
    reserved: "保留，不用于接线",
    follows: (rail) => `逻辑电平跟随 ${rail}`,
    logic: (v) => `${v} 逻辑电平`,
    tolerant5V: "耐受 5 V",
    about: "约 ",
    sep: "，",
  },
  warnings: {
    badge: (problems, todos) => {
      if (problems > 0) return `${problems} 个问题${todos ? ` · ${todos} 项待完成` : ""}`;
      return todos ? `${todos} 项待完成` : "没有问题";
    },
    region: "警告",
    none: "没有发现问题。",
    toFinish: "待完成",
    fix: "解决方法：",
    learnMore: "了解更多",
    ask: "询问助手",
    askPrompt: (what) => `解释这条警告并提出修复方案，不要改动其他地方：“${what}”`,
    fixWith: "修复",
    fixPrompt: (what) => `修复这条警告：“${what}”只改它需要改的地方，设计的其他部分保持原样。不要为了消除它而删除或断开任何东西；如果修复需要设计里没有的信息，就什么都不改，并说明需要什么。`,
    footer: "这些检查能发现常见错误，但不能保证设计一定安全。",
  },
  panel: {
    region: listZh(["引脚表", "元件清单", "电源预算"]),
    resize: "调整面板高度",
    tabs: "底部面板",
    pinTable: "引脚表",
    partsList: "元件清单",
    power: "电源预算",
    collapse: "收起面板",
    expand: "展开面板",
    maximize: "调到最高或还原",
    sim3d: "3D",
    larger: "放大视图",
    beside: "并排显示控制台",
  },
  pinTable: {
    build: "开始接线",
    resume: "继续接线",
    closeBuild: "关闭清单",
    wired: "已接线",
    unwired: "未接线",
    mark: "标为已接线",
    unmark: "标为未接线",
    previous: "上一个连接",
    next: "下一个连接",
    review: "查看连接",
    finished: "所有连接均已标为已接线。",
    copyToMark: "创建自己的副本即可记录接线进度。",
    progress: (done, total) => `已接线 ${done} / ${total}`,
    none: "还没有导线。",
    from: "起点",
    to: "终点",
    type: "类型",
    typeWord: typeWordZh,
    freePins: "空闲引脚",
    freeOn: (part, pins) => `${part}：${pins.length ? pins.join("、") : "无"}`,
  },
  partsList: {
    currency: "货币",
    usd: "美元",
    cny: "¥ 人民币",
    none: "还没有元件。",
    part: "元件",
    qty: "数量",
    unit: "单价（约）",
    line: "小计（约）",
    buy: "购买",
    total: "合计（约）",
    unitPrice: (n) => cn`${n}的单价`,
    edited: "已修改",
    resetPrice: (n) => cn`重置${n}的价格`,
    reset: "重置",
    // The two search shops are JD (京东) and Taobao (淘宝); any other shop keeps its own name.
    buyOn: (n, shop) =>
      shop === SEARCH_SHOP
        ? cn`在京东搜索${n}（在新标签页打开）`
        : shop === SEARCH_SHOP_TAOBAO
          ? cn`在淘宝搜索${n}（在新标签页打开）`
          : cn`在${shop}购买${n}（在新标签页打开）`,
    signInNote: (shop) => (shop === SEARCH_SHOP_TAOBAO ? "淘宝可能会先要求你登录。" : "京东可能会先要求你登录。"),
    shopGroup: "购买链接的平台",
    jd: "京东",
    taobao: "淘宝",
    estimate: "（估算）",
  },
  power: {
    load: "负载",
    typical: "典型（mA）",
    peak: "峰值（mA）",
    total: "合计",
    estimate: "（估算）",
  },
  diagram: {
    region: "接线图",
    canvas: "元件和导线",
    mixed: "接口只能连接接口，引脚只能连接引脚。",
    samePart: "线缆不能连接同一个元件上的两个接口。",
    busy: "这个接口已经连接了线缆。",
    alreadyConnected: "这两个引脚已经连接了。",
    live: { title: "实时", high: "高电平", low: "低电平", pwm: "PWM", drive: "电机电流", analog: "模拟电平", float: "悬空", bus: "总线", off: "无电流", power: "电源", ground: "地" },
    wireFailed: "无法添加这条导线。",
    cableFailed: "无法添加这条线缆。",
    ambiguous: "已放大——请点按你要的引脚。",
    covered: "这个引脚被挡住了——请移动视图后再点按。",
    cantTell: "无法判断是哪个引脚——请移动视图，或点按得更近一些。",
    cancelled: (kind) => (kind === "port" ? "已取消连接线缆。" : "已取消连接导线。"),
    chooseOther: (kind) => `请选择另一个${kind === "port" ? "接口" : "引脚"}。按 Esc 取消。`,
    waiting: (part, label, kind) => `${part} · ${label}——点按另一个${kind === "port" ? "接口" : "引脚"}`,
    wireAdded: (a, b) => `已添加导线：${fromToZh(a, b)}。`,
    cableAdded: (a, b) => `已添加线缆：${fromToZh(a, b)}。`,
    selectPart: (part) => `${part}，选择元件`,
    // A label that already says 接口 ("USB-C 电源接口") doesn't take it twice.
    port: (label) => (label.endsWith("接口") ? label : cn`${label}接口`),
    cable: (a, b) => `线缆：${fromToZh(a, b)}`,
    cableFallback: "线缆",
  },
};

/** "从 A 到 B", with a space only where a Latin label meets a Chinese character. */
function fromToZh(a: string, b: string): string {
  return `从${zhGap("从", a[0] ?? "")}${a}${zhGap(a.slice(-1), "到")}到${zhGap("到", b[0] ?? "")}${b}`;
}

export const UI: Record<Lang, UiMessages> = { en, zh };
